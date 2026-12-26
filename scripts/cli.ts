import {
  bindScheduler,
  emergencyPause,
  capacityQuery,
  bindingQuery,
  reconcile,
  targetCommand,
  keyedCreate,
  templates,
  create,
  control,
  hex,
  preview,
  history,
} from "../sdk.ts";
import { readFileSync } from "node:fs";
const [op, arg, id, delay] = process.argv.slice(2);
function plan() {
  if (arg?.endsWith(".json")) {
    const data = JSON.parse(readFileSync(arg, "utf8"));
    return data.p ?? data;
  }
  return templates[Number(arg)]?.plan;
}
switch (op) {
  case "halt":
  case "unhalt":
    console.log(hex(emergencyPause(op === "halt")));
    break;
  case "capacity":
    console.log(hex(capacityQuery()));
    break;
  case "bound":
    console.log(hex(bindingQuery()));
    break;
  case "reconcile":
    console.log(hex(reconcile(+arg)));
    break;
  case "bind":
    console.log(hex(bindScheduler(arg)));
    break;
  case "vote":
    if (!["yes", "no"].includes(id)) throw Error("Specify yes or no");
    console.log(hex(targetCommand(+arg, id === "yes")));
    break;
  case "read":
    console.log(hex(targetCommand(+arg)));
    break;
  case "keyed":
    if (!/^[0-9a-f]{32}$/.test(id ?? ""))
      throw Error("Specify 16 bytes of hex");
    console.log(hex(keyedCreate(plan(), Buffer.from(id, "hex"))));
    break;
  case "list":
    console.table(templates.map(({ name }, id) => ({ id, name })));
    break;
  case "encode":
    if (plan().slot !== undefined)
      throw Error(
        "Use keyed TEMPLATE_ID REQUEST_ID_HEX for a restricted record",
      );
    console.log(hex(create(plan())));
    break;
  case "preview":
    console.log(preview(plan()));
    break;
  case "control":
    console.log(hex(control(+arg, +id, +delay)));
    break;
  case "events":
    console.log(await history(arg, id === undefined ? undefined : +id));
    break;
  default:
    throw Error(
      "list | halt | unhalt | bound | capacity | reconcile JOB | encode/preview TEMPLATE_ID_OR_FILE.json | control ACTION JOB [DELAY] | events URL [JOB]",
    );
}
