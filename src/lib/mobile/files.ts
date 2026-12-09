import { newId } from "./id";
import { device, native } from "./store";
export async function base64(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(Error("Could not read file."));
    reader.onload = () => resolve(String(reader.result).split(",")[1]);
    reader.readAsDataURL(file);
  });
}
export async function saveFile(file: File) {
  if (native())
    return device.saveFile({
      base64: await base64(file),
      name: file.name,
      mime: file.type,
    });
  const url = URL.createObjectURL(file),
    a = document.createElement("a");
  a.href = url;
  a.download = file.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
export async function sharePdf(file: File) {
  const { Filesystem, Directory } = await import("@capacitor/filesystem");
  const { Share } = await import("@capacitor/share");
  const { uri } = await Filesystem.writeFile({
    directory: Directory.Cache,
    path: "shared/" + newId() + "/" + file.name,
    data: await base64(file),
    recursive: true,
  });
  await Share.share({ files: [uri], title: "Share invoice" });
}
