/** 自定义色只为标签底色着色，文字跟随当前主题。 */
export function customTagTint(color?: string): string | undefined {
  return color && /^#[0-9a-f]{6}$/i.test(color) ? color : undefined;
}
