import { Image } from "@nyaapet/ui/admin/display";
const landscape =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 180"><rect width="320" height="180" rx="16" fill="#deedf2"/><circle cx="242" cy="49" r="22" fill="#f1bc75"/><path d="M0 122 96 32 228 148 320 96V168H0Z" fill="#809fa8"/><path d="M0 140 64 88 150 142 230 95 320 144V164Q320 180 304 180H16Q0 180 0 164Z" fill="#385964"/></svg>';
export default function Example() {
  return (
    <Image
      alt="晨光中的山谷"
      width={160}
      height={90}
      src={"data:image/svg+xml," + encodeURIComponent(landscape)}
    />
  );
}
