const path = require('path');

/** Colours, fonts and shadows from the Figma file. "lg" is where the desktop layout starts. */
module.exports = {
  content: [path.join(__dirname, 'templates/*.html'), path.join(__dirname, '../js/*.js')],
  theme: {
    screens: { sm: '640px', md: '768px', lg: '1224px' },
    extend: {
      colors: {
        deep: '#5f0967',
        purple: { DEFAULT: '#764c8d', hover: '#633f78' },
        ink: '#1f1f1f',
        hud: '#334155',
        line: '#a0aed3',
        footer: '#c5d0ec',
      },
      fontFamily: {
        display: ['Fredoka', 'system-ui', 'sans-serif'],
        body: ['Poppins', 'system-ui', 'sans-serif'],
      },
      backgroundImage: {
        'sky-page': 'linear-gradient(#d1e9f9, #e4f3fd 38%, #eaf6fd 62%, #d6edfd 90%)',
      },
      boxShadow: {
        header: '0 3px 12px rgba(77,107,153,.16)',
        btn: '0 4px 6px rgba(0,0,0,.2)',
        card: '0 6px 16px rgba(89,107,166,.18)',
      },
      opacity: { 55: '.55' },
    },
  },
};
