import GameMiniCard from "@/components/GameMiniCard";
import RemoveGameButton from "@/components/profile/RemoveGameButton";
import type { GameBrief, ProfileGameKind } from "@/lib/api";

type ProfileGameCardProps = {
  game: GameBrief;
  /** Manual list name; only needed when the owner can remove the game. */
  kind?: ProfileGameKind;
  /** The owner can remove a game from a manual list; guests only see it. */
  canRemove: boolean;
};

/** Compact game card with an optional "Убрать" control. */
export default function ProfileGameCard({
  game,
  kind,
  canRemove,
}: ProfileGameCardProps) {
  return (
    <div className="flex flex-col">
      <GameMiniCard game={game} />
      {canRemove && kind && <RemoveGameButton slug={game.slug} kind={kind} />}
    </div>
  );
}
