import tailwind from "@tailwindcss/postcss";
import cascadeLayers from "@csstools/postcss-cascade-layers";

export default {
  plugins: [
    tailwind(),
    {
      postcssPlugin: "tsz-admin-shared-css-layer",
      OnceExit(root) {
        // Keep local form overrides comparable to shared controls across Vite chunks.
        root.walkAtRules("layer", (layer) => {
          if (layer.params === "ui-base")
            layer.replaceWith(...(layer.nodes ?? []));
        });
      }
    },
    cascadeLayers()
  ]
};
