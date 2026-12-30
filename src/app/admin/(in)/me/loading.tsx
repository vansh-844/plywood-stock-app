import { Bones, FieldBones, TitleBones } from "@/ui/skeleton";

export default function Loading() {
  return <><TitleBones back="/admin" /><Bones><FieldBones fields={["Current password", "New password"]} /><span className="btn btn-main min-h-[58px] w-full bg-soft2! text-muted!">Save</span></Bones></>;
}
