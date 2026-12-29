import Svg, { Path, Rect } from 'react-native-svg';

export type FoodIcon = 'scan' | 'mic' | 'search';

/** Line icons of the three ways to add a food. */
export function Icon({ name, color, size = 22 }: { name: FoodIcon; color: string; size?: number }) {
  const line = { stroke: color, strokeWidth: 1.8, strokeLinecap: 'round' as const, fill: 'none' };
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" aria-hidden>
      {name === 'scan' ? (
        <Path d="M3 8V5a2 2 0 0 1 2-2h3M16 3h3a2 2 0 0 1 2 2v3M21 16v3a2 2 0 0 1-2 2h-3M8 21H5a2 2 0 0 1-2-2v-3M7.5 8v8M11 8v8M13.5 8v8M16.5 8v8" {...line} />
      ) : name === 'mic' ? (
        <>
          <Rect x={9} y={3} width={6} height={11} rx={3} {...line} />
          <Path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3" {...line} />
        </>
      ) : (
        <Path d="M10.5 17a6.5 6.5 0 1 1 0-13 6.5 6.5 0 0 1 0 13ZM15.5 15.5 21 21" {...line} />
      )}
    </Svg>
  );
}
