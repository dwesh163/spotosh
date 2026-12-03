import { route } from "@/lib/route";
import { lastfm } from "@/services/lastfm";
import { similarQuerySchema } from "@/validations/track";

export const GET = route(similarQuerySchema, ({ artist, track }) => lastfm.similar(artist, track));
