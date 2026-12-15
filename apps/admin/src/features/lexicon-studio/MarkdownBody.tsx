import { memo } from "react";
import Markdown from "react-markdown";
import gfm from "remark-gfm";

export const MarkdownBody = memo(function MarkdownBody({
  text
}: {
  text: string;
}) {
  return (
    <div className="studio-markdown">
      <Markdown
        remarkPlugins={[gfm]}
        skipHtml
        disallowedElements={["img", "a", "input"]}
        unwrapDisallowed
        components={{
          h1: "h3",
          h2: "h3",
          table: ({ children }) => (
            <div className="studio-table" tabIndex={0}>
              <table>{children}</table>
            </div>
          )
        }}
      >
        {text}
      </Markdown>
    </div>
  );
});
