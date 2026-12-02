import GameMiniCard from "@/components/GameMiniCard";
import RemoveGameButton from "@/components/profile/RemoveGameButton";
import type { GameBrief, ProfileGameKind } from "@/lib/api";

type ProfileGameCardProps = {
  game: GameBrief;
  kind: ProfileGameKind;
  /** The owner can remove a game; guests only see the list. */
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
      {canRemove && <RemoveGameButton slug={game.slug} kind={kind} />}
    </div>
  );
}
