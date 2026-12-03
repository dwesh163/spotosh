import { route } from "@/lib/route";
import { deezer } from "@/services/deezer";
import { searchQuerySchema } from "@/validations/track";

export const GET = route(searchQuerySchema, ({ q }) => deezer.search(q));
