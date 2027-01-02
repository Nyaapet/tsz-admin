import { useContentTranslation, ContentText } from "@/features/content/i18n";
import { InfoIcon } from "lucide-react";
import { Col, Row } from "@nyaapet/ui/admin/display";
import { Form, Input, InputNumber } from "@nyaapet/ui/admin/forms";
import { Popover } from "@nyaapet/ui/admin/overlays";
import type { ReactNode } from "react";

/**
 * 字段说明收进标签右侧的问号：这些话挂在输入框下面会把弹窗撑高一截，
 * 又不是每次填都要读。标签文本只保留字段名，按标签定位的测试不受影响。
 */
export function LabelWithHint({
  label,
  hint
}: {
  label: string;
  hint: ReactNode;
}) {
  return (
    <span>
      {label}
      <Popover content={hint}>
        <InfoIcon
          aria-hidden
          style={{
            marginInlineStart: 4,
            color: "var(--ui-color-text-secondary)",
            cursor: "help"
          }}
        />
      </Popover>
    </span>
  );
}

export interface PartOfSpeechSharedPlaceholders {
  name_zh: string;
  short_name_zh: string;
  name_en: string;
  abbreviation: string;
  full_name_en: string;
}

/** 后端 sort_order 是 PostgreSQL INTEGER，超出范围会被 422 挡回。 */
const SORT_ORDER_MIN = -2147483648;
const SORT_ORDER_MAX = 2147483647;

interface Props {
  placeholders: PartOfSpeechSharedPlaceholders;
}

/**
 * 基本词性、细分词性与词形变化共用的表单字段：正式中文 / 简洁显示、正式英文 / 英文缩写、
 * 英文全称 / 序号。校验规则与后端契约一致（中英文名 64、简洁显示与缩写 16、
 * 英文全称 200 且须含英文字母、序号是 32 位有符号整数）。
 */
export function PartOfSpeechSharedFields({ placeholders }: Props) {
  const { t } = useContentTranslation();
  return (
    <>
      <Row gutter={16}>
        <Col span={12}>
          <Form.Item
            name="name_zh"
            label={t("name_zh")}
            rules={[
              {
                required: true,
                whitespace: true,
                message: <ContentText message="name_zh_required" />
              },
              { max: 64, message: <ContentText message="name_zh_max" /> }
            ]}
          >
            <Input placeholder={placeholders.name_zh} />
          </Form.Item>
        </Col>
        <Col span={12}>
          <Form.Item
            name="short_name_zh"
            label={t("short_name_zh")}
            rules={[
              {
                required: true,
                whitespace: true,
                message: <ContentText message="short_name_required" />
              },
              { max: 16, message: <ContentText message="short_name_max" /> }
            ]}
          >
            <Input placeholder={placeholders.short_name_zh} />
          </Form.Item>
        </Col>
      </Row>
      <Row gutter={16}>
        <Col span={12}>
          <Form.Item
            name="name_en"
            label={t("name_en")}
            rules={[
              {
                required: true,
                whitespace: true,
                message: <ContentText message="name_en_required" />
              },
              { max: 64, message: <ContentText message="name_en_max" /> }
            ]}
          >
            <Input placeholder={placeholders.name_en} />
          </Form.Item>
        </Col>
        <Col span={12}>
          <Form.Item
            name="abbreviation"
            label={t("abbreviation")}
            rules={[
              {
                required: true,
                whitespace: true,
                message: <ContentText message="abbreviation_required" />
              },
              { max: 16, message: <ContentText message="abbreviation_max" /> }
            ]}
          >
            <Input placeholder={placeholders.abbreviation} />
          </Form.Item>
        </Col>
      </Row>
      <Row gutter={16}>
        {/* 与上面两行同样对半分，四个输入框才在一条竖线上。 */}
        <Col span={12}>
          <Form.Item
            name="full_name_en"
            label={t("full_name_en")}
            rules={[
              {
                required: true,
                whitespace: true,
                message: <ContentText message="full_name_required" />
              },
              { max: 200, message: <ContentText message="full_name_max" /> },
              {
                pattern: /[A-Za-z]/,
                message: <ContentText message="full_name_letters" />
              }
            ]}
          >
            <Input placeholder={placeholders.full_name_en} />
          </Form.Item>
        </Col>
        <Col span={12}>
          <Form.Item
            name="sort_order"
            // 列表按序号从小到大排，相同序号再按创建时间。留出间隔就能插队。
            label={
              <LabelWithHint label={t("sort_order")} hint={t("sort_help")} />
            }
            rules={[
              {
                required: true,
                message: <ContentText message="sort_required" />
              }
            ]}
          >
            <InputNumber
              style={{ width: "100%" }}
              // 细分词性要选完父级才预填，空着的时候框里就是这句引导。
              placeholder={t("sort_help")}
              precision={0}
              min={SORT_ORDER_MIN}
              max={SORT_ORDER_MAX}
            />
          </Form.Item>
        </Col>
      </Row>
    </>
  );
}
