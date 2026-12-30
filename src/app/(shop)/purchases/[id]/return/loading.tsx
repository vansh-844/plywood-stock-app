import { ReturnBones } from "@/ui/return-bones";

export default function Loading() {
  return <ReturnBones title="Send items back" all="Everything goes back" save="Choose what goes back" choices={[{ title: "What about the money?", items: ["Take off what the shop owes", "They gave the money back"] }]} />;
}
