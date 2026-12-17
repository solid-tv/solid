import * as s from 'solid-js'
import * as lng from '@solidtv/solid'
import { chainFunctions } from './utils/chainFunctions.js'

export interface MarqueeAnimationProps {
  /** delay in ms between animations, @default 1000 */
  delay?: number
  /** pixels per second, @default 200 */
  speed?: number
  /**
   * distance between the end of the text and the start of the next animation
   * @default `0.5 * clipWidth`
   */
  scrollGap?: number
  /** easing function, @default 'linear' */
  easing?: string
}

export interface MarqueeControlProps {
  /** whether to scroll the text or show it contained */
  marquee: boolean
}

export interface MarqueeTextProps
  extends lng.TextProps, MarqueeControlProps, MarqueeAnimationProps {
  /** width of the container */
  clipWidth: number
}

export interface MarqueeProps
  extends lng.NewOmit<lng.NodeProps, 'children'>, MarqueeControlProps, MarqueeAnimationProps {
  textProps?: lng.TextProps
  children:   lng.TextProps['children']
}

const SAFETY_MARGIN = 10

/**
 * MarqueeText is a component that scrolls text when it overflows the container.
 *
 * @example
 * ```tsx
 * <view width={400} height={28} clipping>
 *   <MarqueeText
 *     clipWidth={400}
 *     marquee={inFocus()}
 *     speed={200}
 *     delay={1000}
 *     scrollGap={24}
 *     easing='ease-in-out'
 *   >
 *     This is a long text that will scroll when it overflows the container.
 *   </MarqueeText>
 * </view>
 */
export function MarqueeText(props: MarqueeTextProps) {

  // What the texts take: everything but the marquee's own props, which no
  // text node has a use for. Turning `marquee` on and off then runs none of
  // their spreads again.
  const textProps = s.omit(props, 'marquee', 'clipWidth', 'speed', 'delay', 'scrollGap', 'easing')

  const [textWidth, setTextWidth] = s.createSignal(0)
  // Whether the contained text may be wider than it shows: the renderer cut
  // it (`truncated`), or it has no width to be cut to and cannot tell.
  const [mayOverflow, setMayOverflow] = s.createSignal(false)

  // Never a text not measured yet (width 0), whose copies may not exist: a
  // clip narrower than the margin would say that one is wider.
  const shouldScroll = s.createMemo(() => props.marquee && textWidth() > Math.max(0, props.clipWidth - SAFETY_MARGIN))

  // The two copies that scroll are made the first time the text is focused
  // while it may overflow, and kept from then on. A text that fits never has
  // them: focusing it makes no node.
  const hasCopies = s.createMemo<boolean>(p => p || (props.marquee && mayOverflow()))

  // The compute reads everything the animation is built from, so the effect
  // restarts it when any of them changes; null while the text does not scroll.
  s.createEffect(
    () => shouldScroll()
      ? {
          distance: textWidth() + (props.scrollGap ?? (props.clipWidth * 0.5)),
          speed: props.speed || 200,
          delay: props.delay ?? 1000,
          easing: props.easing,
        }
      : null,
    (scroll) => {
      if (!scroll) return

      const options: lng.AnimationSettings = {
        duration: scroll.distance / scroll.speed * 1000,
        delay: scroll.delay,
        loop: true,
        easing: scroll.easing,
      }

      text1.lng.x = 0
      text2.lng.x = scroll.distance

      const a1 = text1.lng.animate!({x: -scroll.distance}, options).start()
      const a2 = text2.lng.animate!({x: 0}, options).start()

      return () => {
        a1.stop()
        a2.stop()
      }
    },
  )

  const events = {loaded(el: lng.ElementNode) {setTextWidth(el.width)}}

  // The contained text tells whether it was cut. The app's own handlers (a
  // node's events are read once, when it renders) still hear it.
  const containedEvents: lng.OnEvent = s.untrack(() => ({
    ...props.onEvent,
    loaded(el, payload) {
      props.onEvent?.loaded?.call(el, el, payload)
      setMayOverflow(
        (payload as {truncated?: boolean} | undefined)?.truncated === true ||
        !((el.maxWidth as number) > 0)
      )
    },
  }))

  let text1!: lng.ElementNode
  let text2!: lng.ElementNode
  return (
    <>
      {hasCopies() && <>
        <text {...textProps} ref={text1} hidden={!shouldScroll()} maxLines={1} onEvent={events} />
        <text {...textProps} ref={text2} hidden={!shouldScroll()} maxLines={1} />
      </>}
      <text {...textProps} maxLines={1} hidden={shouldScroll()} contain='width' onEvent={containedEvents} />
    </>
  )
}

/**
 * Marquee is a component that scrolls text when it overflows the container.
 * It uses the {@link MarqueeText} component to do the actual scrolling.
 *
 * @example
 * ```tsx
 * <Marquee
 *   width={400}
 *   marquee={inFocus()}
 *   easing='ease-in-out'
 *   textProps={{
 *     fontSize: 28,
 *   }}
 * >
 *   This is a long text that will scroll when it overflows the container.
 * </Marquee>
 * ```
 */
export function Marquee(props: MarqueeProps) {
  const [clipWidth, setClipWidth] = s.createSignal(s.untrack(() => props.width || 0));

  // Made once: Solid 2.0 has no `/* @once */`, and a call in the JSX below
  // would run again every time the spread does.
  const onLayout = s.untrack(() => chainFunctions(props.onLayout, (e: lng.ElementNode) => setClipWidth(e.width)));

  return (
    <view
      {...props}
      height={props.height || props.textProps?.lineHeight || ((props.textProps?.fontSize || 16) * 1.5)}
      onLayout={onLayout}
      clipping={props.marquee}
    >
      <MarqueeText
        {...props.textProps}
        marquee={props.marquee}
        clipWidth={clipWidth()}
        speed={props.speed}
        delay={props.delay}
        scrollGap={props.scrollGap}
        easing={props.easing}
      >
        {props.children}
      </MarqueeText>
    </view>
  )
}
