import { onDisable, onEnable, useEntityId } from "#gwen/actor";
import { isEntityDormant, type GwenEngine } from "#gwen/core";
import { getCurrentScope } from "@gwenjs/kit";

/**
 * Tells `show`, now and at each change, if what the factory makes is on the screen: not while its
 * scene sleeps, its actor waits in its pool or the game pauses it, but well under a modal scene.
 */
export function followOwner(engine: GwenEngine, show: (shown: boolean) => void): void {
  const scope = getCurrentScope();
  const isActor = scope?.meta.type === "actor";
  // At a hot reload. An actor with no component never reads as dormant.
  let parked = scope?.state === "dormant" || (isActor && isEntityDormant(engine, useEntityId()));
  const tell = (): void => show(!parked && scope?.state !== "asleep");
  tell();
  scope?.onStateChange((state) => {
    if (state === "active" || state === "dormant") parked = state === "dormant";
    tell();
  });
  if (!isActor) return;
  // Under a modal scene the state is `covered`, in the pool or not: only the pool tells.
  const park = (value: boolean) => (): void => {
    // The game may have paused it since, in `onReset`.
    parked = value || scope?.state === "dormant";
    tell();
  };
  onDisable(park(true));
  onEnable(park(false));
}
