import { route } from "@/lib/route";
import { deezer } from "@/services/deezer";
import { idQuerySchema } from "@/validations/track";

export const GET = route(idQuerySchema, ({ id }) => deezer.playlistTracks(id));
