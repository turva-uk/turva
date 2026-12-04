/**
 * SafetyFileFrame
 *
 * The app's frame around a made-up page of the demo safety file, signed in
 * as the lead CSO, with the side bar's trail running from "Safety files"
 * through the file to the open page: Safety files › BP@Home › Supplier
 * documents.
 *
 * `AppFrame` names a single sublink, and a page inside a safety file needs
 * a trail, so this names the trail itself, from inside the frame's
 * provider, as a real page does with `usePageSublink`.
 *
 * Made up for the journey's story 9, and never imported by the app.
 */

import type { ReactNode } from "react";
import { usePageSublink } from "@/components/navigation/pageSublink";
import AppFrame from "./AppFrame";
import { fileTrail, type TrailLink } from "./sampleSupplierDocument";

type Props = {
  /** The links beneath the file, outermost first, ending at the open page */
  trail: readonly TrailLink[];
  /** The made-up page */
  children: ReactNode;
};

/** Names the trail, inside the provider the side bar reads. */
function FileTrail({ trail }: { trail: readonly TrailLink[] }) {
  usePageSublink(fileTrail(trail));

  return null;
}

export default function SafetyFileFrame({ trail, children }: Props) {
  return (
    <AppFrame signedInAs="the lead CSO">
      <FileTrail trail={trail} />
      {children}
    </AppFrame>
  );
}
