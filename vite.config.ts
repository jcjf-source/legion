import { defineConfig, type Plugin } from 'vite';

/** Folds the script and styles into index.html, so the whole game is one file you can host or send. */
function singleFile(): Plugin {
  return {
    name: 'single-file',
    enforce: 'post',
    generateBundle(_, bundle) {
      const page = bundle['index.html'];
      if (page?.type !== 'asset') return;
      let html = String(page.source);
      for (const [name, f] of Object.entries(bundle)) {
        const file = name.replace(/[.\\/]/g, '\\$&');
        if (f.type === 'chunk') {
          const code = f.code.replace(/<\/script/g, '<\\/script');
          html = html.replace(new RegExp(`<script[^>]*${file}[^>]*></script>`), '');
          html = html.replace('</body>', () => `<script type="module">${code}</script>\n</body>`);
        } else if (name.endsWith('.css')) {
          html = html.replace(new RegExp(`<link[^>]*${file}[^>]*>`), () => `<style>${f.source}</style>`);
        } else continue;
        delete bundle[name];
      }
      page.source = html;
    },
  };
}

// Relative base so the normal build also works from a sub-path or a plain file host.
export default defineConfig(({ mode }) => ({
  base: './',
  plugins: mode === 'single' ? [singleFile()] : [],
  build: {
    outDir: mode === 'single' ? 'dist-single' : 'dist',
    chunkSizeWarningLimit: 900,
    modulePreload: false,
  },
}));
