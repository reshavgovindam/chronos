import "@fontsource-variable/bodoni-moda";
import "@fontsource-variable/bodoni-moda/wght-italic.css";
import "@fontsource-variable/space-grotesk";
import "@xyflow/react/dist/style.css";
import "./style.css";
export const metadata = {
  title: "CHRONOS · Programmable Time",
  description:
    "Build a workflow, run compiled Vara programs locally and inspect block-by-block receipts. A scheduling laboratory by Reshav Govindam.",
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
