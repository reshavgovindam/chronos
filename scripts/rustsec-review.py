"""Produce a fail-closed, version-specific RustSec review from cargo audit --json."""
import json, subprocess, sys
from pathlib import Path

audit=json.load(open(sys.argv[1]))
out=Path("reports/hardening")
def tree(*args):
    return subprocess.check_output(["cargo","tree","--locked","--offline",*args],text=True).replace(str(Path.cwd()),"<repo>")
wasm=tree("--target","wasm32v1-none","--workspace","-e","normal,build","--prefix","none")
native=tree("--prefix","none")
features=tree("-e","features","-i","wasmtime@44.0.3")
assert not any(x in native for x in ["wasmtime-wasi ","wasi-common "])
assert not any('wasmtime feature "' + x + '"' in features for x in ["component-model","gc","async","threads","pooling-allocator"])
groups={
 "Component ABI absent (core modules only)": "0085 0648 0093 0646 0316 0633 0363 0092 0091 0424 0327 0362",
 "WASI host absent": "0571 0566 0020 0021 0269",
 "No GC feature or GC references": "0640 0693",
 "No pooling allocator feature": "0088",
 "No async fiber feature": "0691",
 "No shared guest memory or threads feature": "2025-0118",
 "AArch64 only. Reassess on other hosts": "0096 0379",
 "Windows only. Reassess on other hosts": "2024-0438",
 "No guest SIMD in wasm32v1-none. Keep target fixed": "0087 2023-0091",
 "No 64-bit tables in these wasm32 modules": "0086",
 "OPEN Winch enabled in Gear 44. Restrict to embedded guests and upgrade engine": "0094 0095 0089",
 "OPEN compiler or JIT risk. Fixed modules limit exposure. Require patched Gear": "0634 0638 0637 0639 0380",
 "OPEN runtime API or resource risk. No clearance for transitive host calls": "0642 0222 0569 0567 0359",
 "OPEN native only. No secret processing in lab. Require crypto-bigint 0.7.6 or later": "0387",
 "OPEN native only. No wallet validation delegated to gTest. Require dalek 5.1 or later": "0620",
 "OPEN native logs. Restrict input to hex and integers, suppress child diagnostics. Require subscriber 0.3.20 or later": "2025-0055",
}
review={("RUSTSEC-"+(i if "-" in i else "2026-"+i)):k for k,v in groups.items() for i in v.split()}
entries={}
packages=set()
for hit in audit["vulnerabilities"]["list"]:
    a,p=hit["advisory"],hit["package"]
    key=a["id"]
    name=p["name"]+"@"+p["version"]
    assert name.replace("@"," v") not in wasm
    packages.add(name)
    entries.setdefault(key,[a["title"],[],hit["versions"]["patched"]])[1].append(name)
assert set(entries)==set(review),set(entries)^set(review)
assert packages=={"wasmtime@8.0.1","wasmtime@44.0.3","crypto-bigint@0.5.5","curve25519-dalek@4.1.3","tracing-subscriber@0.2.25"}
evidence="Wasm normal and build graph\n"+wasm
for name in sorted(packages):
    path=tree("-i",name)
    assert "gtest v2.2.1" in path
    evidence+="\n"+path+"\n"+tree("-e","features","-i",name,"--depth","1")
(out/"dependency-paths.txt").write_text(evidence)
lines=["# RustSec review for CHRONOS on Linux x86-64","",
"Database commit `"+audit["database"]["last-commit"]+"`. "+str(audit["vulnerabilities"]["count"])+" matches across "+str(len(entries))+" IDs. Every affected version is absent from both release Wasm dependency trees. See [inverse paths and features](dependency-paths.txt). The native gTest lab remains restricted. No advisory is suppressed.",
"",
"Gear sandbox host 2.2.1 requires Wasmtime 44.0.1-compatible releases with Winch and default features off. gp-wasm-interface 15 requires 8.0.1-compatible releases with defaults off. The latest non-yanked gTest observed on crates.io was 2.2.1. Patched ranges below require upstream changes. Replacing runtime majors locally without validating Gear semantics would invalidate execution evidence. Classifications cover the pinned local build only. They exclude the separately downloaded node binary and other operators.",
"",
"Native lab mitigations include embedding both reviewed modules at build time, bounded numeric and hex input, a minimal child environment, same-host loopback checks and showcase denial. Keep this harness offline on a dedicated trusted host. Treat compiler and host-call findings as release blockers for any exposed native service. No proof of exploitability or absence of exploitability is implied.",
"", "| Advisory | Package | Scope and action | Patched ranges |","|---|---|---|---|"]
for key,(title,names,patch) in sorted(entries.items()):
    lines.append(f"| [{key}](https://rustsec.org/advisories/{key}.html) {title} | {', '.join(names)} | {review[key]} | {' or '.join(patch)} |")
lines+=["","## Other warnings","", "Track maintenance warnings upstream. The paste macro is a build input, so pin and review its source. Unsound native dependencies remain open, including lru via gear-wasmtime-cache and JIT debug via Wasmtime 8.",""]
for kind,items in audit["warnings"].items():
    for v in items:
        p=v["package"]; name=p["name"]+" v"+p["version"]
        scope="Wasm build" if name in wasm else "native" if name in native else "other lock targets"
        lines.append(f"- {v['advisory']['id']} {kind}, {name}, {scope}")
(out/"RustSec.md").write_text("\n".join(lines)+"\n")
