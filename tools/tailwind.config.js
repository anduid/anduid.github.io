// Bangun ulang CSS setelah mengubah kelas Tailwind di HTML/JS:
//   npm i tailwindcss@3.4.17 @tailwindcss/forms @tailwindcss/container-queries
//   npx tailwindcss -c tools/tailwind.config.js -i tools/in.css -o vendor/tailwind.css --minify
// (lalu naikkan ?v= pada <link> tailwind.css di pesaner.html dan CORE di pesaner-sw.js)
module.exports = Object.assign({
    darkMode: "class",
    theme: {
      extend: {
        colors: {
          primary: "#FFB800", "primary-light": "rgba(255,255,255,.14)", "primary-dark": "#EAA400",
          surface: "#1546BE", "surface-card": "rgba(255,255,255,.1)",
          "on-surface": "#FFFFFF", "on-surface-muted": "#BCD3FF",
          accent: "#34D399", danger: "#FF7A7A", bg: "#1546BE",
          royal: {50:"#EEF4FF",100:"#D9E6FF",200:"#BCD3FF",300:"#8EB6FF",400:"#588EFF",500:"#2A66F6",600:"#1D5CE5",700:"#1546BE",800:"#143BA2",900:"#0F2C7A",950:"#091A4B"},
          amberSun: "#FFB800"
        },
        fontFamily: { sans: ["Plus Jakarta Sans", "sans-serif"], display: ["Fredoka", "sans-serif"] }
      }
    }
  }, {
  content: ['./pesaner.html', './js/*.js'],
  plugins: [require('@tailwindcss/forms'), require('@tailwindcss/container-queries')]
});
