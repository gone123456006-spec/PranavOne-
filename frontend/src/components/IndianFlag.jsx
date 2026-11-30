export default function IndianFlag({ width = 20, height = 14, className = '', style = {} }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 900 600"
      width={width}
      height={height}
      className={className}
      style={{ display: 'inline-block', borderRadius: 2, flexShrink: 0, verticalAlign: 'middle', ...style }}
      aria-label="India flag"
      role="img"
    >
      {/* Saffron */}
      <rect width="900" height="200" fill="#FF9933" />
      {/* White */}
      <rect y="200" width="900" height="200" fill="#FFFFFF" />
      {/* Green */}
      <rect y="400" width="900" height="200" fill="#138808" />
      {/* Ashoka Chakra (Navy blue 24-spoke wheel) */}
      <circle cx="450" cy="300" r="90" fill="none" stroke="#000080" strokeWidth="8" />
      <circle cx="450" cy="300" r="12" fill="#000080" />
      {Array.from({ length: 24 }, (_, i) => {
        const angle = (i * 15 * Math.PI) / 180
        const x1 = 450 + 12 * Math.sin(angle)
        const y1 = 300 - 12 * Math.cos(angle)
        const x2 = 450 + 90 * Math.sin(angle)
        const y2 = 300 - 90 * Math.cos(angle)
        return <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} stroke="#000080" strokeWidth="5" />
      })}
    </svg>
  )
}
