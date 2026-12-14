// Suspense fallback for the topics page while her past nights load.

import { LaptopShell } from "@/components/shells/LaptopShell";
import { Spinner } from "@/components/system/Spinner";
import { Eyebrow } from "@/components/system/Eyebrow";

export default function TopicsLoading() {
  return (
    <LaptopShell>
      <div
        style={{
          flex: 1,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: 18,
        }}
      >
        <Spinner size="lg" label="Loading your topics" />
        <Eyebrow color="var(--ink-mid)" size={11}>
          OPENING YOUR TOPICS
        </Eyebrow>
      </div>
    </LaptopShell>
  );
}
