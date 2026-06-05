import './globals.css';

export const metadata = {
  title: 'Cosmic Nebula — for you 🌸',
  description: 'Interactive gravity simulation — trigonometry, vector math, and physics in motion',
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
