"use client";

import { Button } from "@/components/ui/button";

/**
 * A reload, as a button.
 *
 * `location.reload()` rather than a <Link>: the router would try a client-side
 * navigation, and the only thing worth doing from this page is asking the
 * network again.
 */
export default function OfflineRetry({ label }: { label: string }) {
  return (
    <Button type="button" onClick={() => window.location.reload()}>
      {label}
    </Button>
  );
}
