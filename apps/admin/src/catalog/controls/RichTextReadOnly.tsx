import { RichTextReadOnly } from "@tsz/voice-editor/reader";
import "@tsz/voice-editor/reader.css";

export default function Example() {
  return (
    <RichTextReadOnly
      textRole="definition"
      value={{
        version: 2,
        text: "A bright light.",
        annotations: [
          { type: "bold", start: 2, end: 8 },
          { type: "underline", start: 9, end: 14 }
        ]
      }}
    />
  );
}
