/* PelisVidHD — configuración compartida de Tailwind */
  tailwind.config = {
    theme: {
      extend: {
        fontFamily: {
          sans: ['Poppins', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        },
        colors: {
          bg: '#07090d',
          panel: '#11151c',
          panel2: '#171c24',
          accent: 'rgb(var(--accent-rgb) / <alpha-value>)',
          accent2: 'rgb(var(--accent2-rgb) / <alpha-value>)',
        },
        keyframes: {
          fadeUp: {
            '0%': { opacity: '0', transform: 'translateY(14px)' },
            '100%': { opacity: '1', transform: 'translateY(0)' },
          },
          fadeIn: {
            '0%': { opacity: '0' },
            '100%': { opacity: '1' },
          },
          shimmer: {
            '0%': { backgroundPosition: '0% 0' },
            '100%': { backgroundPosition: '-300% 0' },
          },
          floatSlow: {
            '0%,100%': { transform: 'translateY(0px)' },
            '50%': { transform: 'translateY(-6px)' },
          },
        },
        animation: {
          fadeUp: 'fadeUp .7s cubic-bezier(.16,1,.3,1) both',
          fadeIn: 'fadeIn .6s ease both',
          shimmer: 'shimmer 1.25s infinite linear',
          floatSlow: 'floatSlow 5s ease-in-out infinite',
        },
      },
    },
  };
