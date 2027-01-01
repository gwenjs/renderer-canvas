import { defineActor, defineActorPool, onReset, useEntityId, useTransform } from "#gwen/actor";
import { useEngine, useHook } from "#gwen/core";
import { onUpdate } from "#gwen/system";
import { getCurrentScope } from "@gwenjs/kit";
import { useBox, useImage } from "@gwenjs/renderer-canvas/visual";
import { lab, type PieceProps } from "../plugins/lab.js";

/** An actor that draws the boxes, then the pictures it is given. */
export const Piece = defineActor("Piece", (props: PieceProps) => {
  const transform = props.at === null ? undefined : useTransform();
  const place = ({ at, turn = 0, scale = [1, 1] }: PieceProps): void => {
    if (at === null || transform === undefined) return;
    transform.setPosition(at[0], at[1]);
    transform.rotateTo(turn);
    transform.scaleTo(scale[0], scale[1]);
  };
  place(props);
  onReset(place);
  const { speed, at } = props;
  if (speed !== undefined && at !== null) {
    let now = at[0];
    onUpdate((dt) => {
      now += speed * dt;
      transform?.setPosition(now, at[1]);
    });
    const poses = useEngine().inject("transform:2d");
    const ref = poses.track(useEntityId());
    const pose = { x: 0, y: 0, rotation: 0, scaleX: 1, scaleY: 1 };
    // gwen puts an actor between its two last steps in this hook only.
    useHook("engine:render", () => void poses.read(ref, pose));
    lab.place = () => pose.x;
  }
  const scope = getCurrentScope();
  return {
    pause: () => scope?.pause(),
    resume: () => scope?.resume(),
    looks: props.looks.map((look) => useBox(look)),
    images: (props.images ?? []).map((look) => useImage(look)),
  };
});
export const PiecePool = defineActorPool(Piece, { size: 1 });
