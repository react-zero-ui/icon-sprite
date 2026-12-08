import {
  ArrowDown,
  Check,
  Circle,
  CustomIcon,
  IconCheck,
  IconCircle,
  IconHeartFilled,
  IconStarFilled,
  SharpAccessible,
  SharpAddChart,
  SharpAddChartLegacy,
  SharpArrowForward,
  SharpFavorite,
  SharpHome,
  SharpJoinFull,
} from "@react-zero-ui/icon-sprite"

const iconProps = { size: 64 } as const

export default function PresentationParity() {
  return (
    <main
      style={{
        alignContent: "center",
        alignItems: "center",
        display: "grid",
        gap: 24,
        gridAutoRows: "64px",
        gridTemplateColumns: "repeat(4, 64px)",
        justifyContent: "center",
        minHeight: "100vh",
      }}
    >
      <ArrowDown data-testid="default" {...iconProps} />
      <span style={{ color: "rgb(255, 128, 0)" }}>
        <ArrowDown className="text-black" data-testid="text-color" {...iconProps} />
      </span>
      <ArrowDown
        color="rgb(0, 0, 255)"
        data-testid="stroke-over-color"
        stroke="rgb(255, 0, 0)"
        {...iconProps}
      />
      <Circle data-testid="fill" fill="rgb(255, 0, 0)" stroke="rgb(0, 0, 255)" {...iconProps} />
      <Check data-testid="stroke-width" strokeWidth={4} {...iconProps} />
      <ArrowDown data-testid="line-cap" strokeLinecap="square" {...iconProps} />
      <Check data-testid="line-join" strokeLinejoin="bevel" {...iconProps} />
      <IconCheck data-testid="tabler-default" {...iconProps} />
      <Check
        aria-hidden={false}
        aria-label="Check"
        data-testid="accessible"
        role="img"
        {...iconProps}
      />
      <IconHeartFilled data-testid="filled-default" {...iconProps} />
      <span style={{ color: "rgb(255, 128, 0)" }}>
        <IconStarFilled className="text-black" data-testid="filled-text-color" {...iconProps} />
      </span>
      <IconHeartFilled
        color="rgb(0, 0, 255)"
        data-testid="filled-fill-over-color"
        fill="rgb(255, 0, 0)"
        {...iconProps}
      />
      <IconStarFilled
        data-testid="filled-stroke"
        stroke="rgb(0, 0, 255)"
        strokeLinecap="square"
        strokeLinejoin="bevel"
        strokeWidth={4}
        {...iconProps}
      />
      <span
        style={{
          stroke: "rgb(0, 128, 0)",
          strokeLinecap: "square",
          strokeLinejoin: "bevel",
          strokeWidth: 3,
        }}
      >
        <IconStarFilled data-testid="filled-inherited-stroke" {...iconProps} />
      </span>
      <span style={{ color: "rgb(0, 0, 255)", fill: "rgb(255, 0, 0)" }}>
        <IconHeartFilled data-testid="filled-undefined-fill" fill={undefined} {...iconProps} />
      </span>
      <IconHeartFilled
        aria-hidden={false}
        aria-label="Favorite"
        data-testid="filled-accessible"
        role="img"
        {...iconProps}
      />
      <SharpArrowForward data-testid="sharp-default" {...iconProps} />
      <span style={{ color: "rgb(255, 128, 0)" }}>
        <SharpHome className="text-black" data-testid="sharp-text-color" {...iconProps} />
      </span>
      <SharpHome
        color="rgb(0, 0, 255)"
        data-testid="sharp-fill-over-color"
        fill="rgb(255, 0, 0)"
        {...iconProps}
      />
      <SharpArrowForward
        data-testid="sharp-stroke"
        stroke="rgb(0, 0, 255)"
        strokeLinecap="square"
        strokeLinejoin="bevel"
        strokeWidth={4}
        {...iconProps}
      />
      <SharpFavorite
        aria-hidden={false}
        aria-label="Favorite"
        data-testid="sharp-accessible"
        role="img"
        {...iconProps}
      />
      <SharpAccessible data-testid="sharp-circle" {...iconProps} />
      <SharpAddChart
        data-testid="sharp-complex-stroke"
        stroke="rgb(0, 0, 255)"
        strokeWidth={2}
        {...iconProps}
      />
      <SharpAddChartLegacy data-testid="sharp-legacy" {...iconProps} />
      <SharpJoinFull data-testid="sharp-ellipse" {...iconProps} />
      <Circle
        className="fill-[#ff0000] stroke-[#0000ff] stroke-[3]"
        data-testid="tailwind-lucide"
        fill="lime"
        stroke="orange"
        strokeWidth={1}
        {...iconProps}
      />
      <IconCircle
        className="fill-[#ff0000] stroke-[#0000ff] stroke-[3]"
        data-testid="tailwind-tabler-outline"
        {...iconProps}
      />
      <IconHeartFilled
        className="fill-[#ff0000] stroke-[#0000ff] stroke-[3]"
        data-testid="tailwind-tabler-filled"
        {...iconProps}
      />
      <SharpHome
        className="fill-[#ff0000] stroke-[#0000ff] stroke-[3]"
        data-testid="tailwind-sharp"
        {...iconProps}
      />
      <SharpFavorite
        className="fill-current stroke-current stroke-4 text-[#00ff00]"
        data-testid="tailwind-current-color"
        {...iconProps}
      />
      <CustomIcon
        className="fill-[#ff0000] stroke-[#0000ff] stroke-[3]"
        data-testid="custom-tailwind"
        {...iconProps}
        src="/brand-icons/parity-inherit.svg"
      />
      <CustomIcon
        className="fill-[#ff0000] stroke-[#0000ff] stroke-[3]"
        data-testid="custom-tailwind-fixed"
        {...iconProps}
        src="/brand-icons/parity-fixed.svg"
      />
      <CustomIcon
        color="orange"
        data-testid="custom-fixed"
        fill="lime"
        stroke="purple"
        {...iconProps}
        src="/brand-icons/parity-fixed.svg"
      />
      <CustomIcon
        color="black"
        data-testid="custom-fixed-again"
        fill="yellow"
        stroke="cyan"
        {...iconProps}
        src="/brand-icons/parity-fixed.svg"
      />
      <CustomIcon
        data-testid="custom-inherit"
        fill="red"
        stroke="blue"
        strokeWidth={2}
        {...iconProps}
        src="/brand-icons/parity-inherit.svg"
      />
      <CustomIcon
        color="blue"
        data-testid="custom-current-color"
        fill="red"
        {...iconProps}
        src="/brand-icons/parity-current-color.svg"
      />
      <CustomIcon data-testid="custom-nested" {...iconProps} src="/brand-icons/parity-nested.svg" />
    </main>
  )
}
