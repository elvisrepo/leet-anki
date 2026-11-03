// Production uses Webpack for both web and desktop releases.
// Development keeps its Turbopack Tailwind loader.
const config = {
  plugins: process.env.NODE_ENV === 'production' ? { '@tailwindcss/postcss': {} } : {},
};
export default config;
