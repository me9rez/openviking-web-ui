export default function Footer() {
  const year = new Date().getFullYear()

  return (
    <footer className="app-footer">
      <div className="app-footer-inner">
        <p className="m-0 text-sm">© {year} OpenViking Web Console</p>
        <p className="m-0 text-xs tracking-[0.08em] uppercase">Built with TanStack Start + Ant Design</p>
      </div>
    </footer>
  )
}
