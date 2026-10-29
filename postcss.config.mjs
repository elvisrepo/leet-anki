// Webpack's production path needs Tailwind's PostCSS integration. Development
// already transforms styles through the existing Turbopack loader.
const config = {
  plugins: process.env.LEETANKI_DESKTOP_BUILD ? { '@tailwindcss/postcss': {} } : {},
};
export default config;
