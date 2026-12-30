import { ReturnBones } from "@/ui/return-bones";

export default function Loading() {
  return <ReturnBones title="Return items" all="Everything came back" save="Choose what came back" choices={[{ title: "Can it be sold again?", items: ["Yes, back in stock", "No, damaged"] }, { title: "What about the money?", items: ["Take off what they owe", "Give money back"] }]} />;
}
