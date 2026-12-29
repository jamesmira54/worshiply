import { OfflineApp } from "@/components/offline/OfflineApp";

// The page public/sw.js serves, under any URL, when the network is unavailable.
export default function Page() {
  return <OfflineApp />;
}
