/** @type {import('tailwindcss').Config} */
import { pulseGraphTailwindConfig } from '@pulsegraph/tokens/tailwind-config';

export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  darkMode: 'class',
  theme: {
    extend: pulseGraphTailwindConfig,
  },
  plugins: [],
};
