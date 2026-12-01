import { redirect } from "next/navigation";

/** The panel starts from the game list. */
export default function ModeratorPage() {
  redirect("/moderator/games");
}
