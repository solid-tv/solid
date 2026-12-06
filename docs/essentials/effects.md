# Shaders and Effects

The shader prop allows you to specify a custom shader. Most of the common use ones have shortcuts like `borderRadius`, `border`, `linearGradient`. These shortcuts get combined to create one dynamic shader from the Renderer. The order that they are listed in the props / style object affect how it gets created and could change the UI. Typically you want borderRadius to be the last one. If you have a custom shader, you'll need to use the `shader` prop and create it directly. A shader type named in a `shader` tuple must be registered with the renderer first, with `renderer.registerShaderType(name, type)`; renderer 2.0 draws nothing for an unregistered name and warns. `registerDefaultShaders(renderer)` registers the types Solid's style shortcuts create (`rounded`, `roundedWithBorder`, `roundedWithShadow`, `roundedWithBorderWithShadow`, `shadow`, `holePunch`, `dashedBorder`, `linearGradient`, `radialGradient`). Check out this [example](https://github.com/lightning-js/renderer/blob/main/examples/tests/dynamic-shader.ts) from the renderer for more information.

```jsx
const RoundedRectangle = ['RoundedRectangle', { radius: 6 }];
function Button(props) {
  return (
    <view
      {...props}
      forwardStates
      style={buttonStyles.container}
      shader={RoundedRectangle}
    >
      <view style={buttonStyles.topBar} shader={RoundedRectangle}></view>
      <text style={buttonStyles.text}>{props.children}</text>
    </view>
  );
}
```

## Border and borderRadius

`border` and `borderRadius` are special props which create effects for the DynamicShader found in the SolidTV Renderer. These props can be set on the JSX or style object. The order in which you set the props determine how they are applied in the shader. Meaning you probably want to set borderRadius first. You can also set individual borders via `borderLeft`, `borderRight`, `borderTop`, `borderBottom`. These properties do not support animations.

```js
const style = {
  borderRadius: 30,
  border: { width: 10, color: 0x000000ff },
};

// or

const style = {
  borderLeft: { width: 10, color: 0x000000ff },
  borderRight: { width: 10, color: 0x000000ff },
};
```

## Dashed Border

`dashedBorder` clips the node's fill to a rounded rectangle and draws a dashed border inside its edge, e.g. for an empty placeholder. The dashes follow the corners, and the dash and gap are stretched slightly so that a whole number of dashes fits the perimeter. A transparent node draws only the dashes. A `gap` of 0 draws a solid border. It is a shader of its own, so it can't be combined with `border`, `borderRadius` or `shadow` on the same node. Its `color` takes a hex string such as `"#ffffff33"` (converted by the [hex color transform](../tools/hex_color_transform.md)) or a number such as `0xffffff33`. Needs `@solidtv/renderer` 2.0.9 or later.

```jsx
<view
  width={300}
  height={170}
  dashedBorder={{
    radius: 16,
    width: 2,
    color: '#ffffff33',
    dash: 10,
    gap: 10,
  }}
/>
```

The DOM renderer draws it with CSS gradients, so `dash`, `gap`, `width`, `color` and `radius` work there too: a dashed strip per side and, with a `radius`, a quarter ring per corner. Each rounded corner is drawn as one dash, which is longer than `dash` when the radius is large.

## Linear Gradient & Radial Gradient

`linearGradient` and `radialGradient` are effects that can be used by setting the effects prop.

```jsx
import { deg2Rad } from '@solidtv/solid';

<view
  effects={{
    linearGradient: {
      angle: deg2Rad(225),
      width: 300,
      height: 300,
      stops: [0.1, 0.5],
      colors: [0xff0000ff, 0x00000000],
    },
  }}
/>;
```

```jsx
<view
  width={300}
  height={300}
  effects={{
    radialGradient: {
      pivot: [225],
      width: 300,
      height: 300,
      stops: [0.1, 0.5],
      colors: [0xff0000ff, 0x00000000],
    },
  }}
/>
```

You can have as many stops or colors as you like.
