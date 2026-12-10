// Suspense fallback for the past-night page while its games and questions load.

import { LaptopShell } from "@/components/shells/LaptopShell";
import { Spinner } from "@/components/system/Spinner";
import { Eyebrow } from "@/components/system/Eyebrow";

export default function PastNightLoading() {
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
        <Spinner size="lg" label="Loading your night" />
        <Eyebrow color="var(--ink-mid)" size={11}>
          OPENING YOUR NIGHT
        </Eyebrow>
      </div>
    </LaptopShell>
  );
}
