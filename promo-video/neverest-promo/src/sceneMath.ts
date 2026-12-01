// Helpers the overlay uses to pin labels to things on the globe.
import { AOI, camAt, pick, project, QUAKE } from "./camera";
import { GEO_R } from "./Globe";
import { llToV } from "./sim";

export { AOI, pick, project, QUAKE };

// A point on the geostationary belt on the far side of Earth, so it sits
// near the top of the frame in the wide shot.
export const GEO_LABEL = (f: number) => llToV(0, camAt(f).lon + 180 - 28, GEO_R);
