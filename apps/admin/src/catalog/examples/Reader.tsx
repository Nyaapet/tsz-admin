import "./examples.css";
import { EditorContainer, ComparisonReader } from "@nyaapet/ui/admin/editor";
import { Tag } from "@nyaapet/ui/admin/display";
import { BookOpen } from "lucide-react";
export default function Reader() {
  return (
    <EditorContainer className="catalog-example">
      <ComparisonReader
        title="词典匹配"
        summary="3 条结果"
        labels={{
          compare: "对照草稿",
          comparison: "当前草稿",
          note: "未保存",
          back: "返回匹配"
        }}
        comparison={
          <>
            <h3>
              light <Tag>名词</Tag>
            </h3>
            <p>光，光线</p>
            <p>Light filled the room.</p>
          </>
        }
        items={[
          [
            "名词",
            "光，光线",
            "a form of energy that allows us to see",
            "The room was full of light."
          ],
          [
            "形容词",
            "轻的，轻便的",
            "easy to lift or carry",
            "My suitcase is very light."
          ],
          [
            "动词",
            "点燃，照亮",
            "to make something start burning",
            "They lit a fire."
          ]
        ].map(([kind, excerpt, definition, example]) => ({
          id: kind!,
          title: kind,
          excerpt: excerpt!,
          detail: (
            <>
              <h2 className="tsz-words">
                light <Tag>{kind}</Tag>
              </h2>
              <span className="tsz-phonetics">/laɪt/</span>
              <p className="example-reading">{definition}</p>
              <p>{excerpt}</p>
              <p>{example}</p>
            </>
          ),
          footer: (
            <>
              <BookOpen />
              内置示例词典
            </>
          )
        }))}
      />
    </EditorContainer>
  );
}
