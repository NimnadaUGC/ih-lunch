Apple's Liquid Glass: A Comprehensive Design & Animation Guide
Following its unveiling at the Worldwide Developers Conference (WWDC) on June 9, 2025, Apple's "Liquid Glass" has been established as the new, unified design language for its entire suite of operating systems, including iOS 26, iPadOS 26, macOS Tahoe, watchOS 26, and tvOS 26. This guide provides a detailed overview of its design principles, animation guidelines, and core features.

The philosophy behind Liquid Glass is to create an interface that feels more like a dynamic, tangible material than a static digital screen. It moves away from the flat design era, embracing depth, physicality, and responsiveness to user interaction.

Part 1: Core Design Principles
The visual identity of Liquid Glass is built on a foundation of materiality, light, and adaptivity. It is designed to be both beautiful and functional, creating a clear hierarchy between content and interactive elements.

1.1 The Liquid Glass Material
The foundational element is a new "material" that combines the optical properties of glass with the physics of a lightweight liquid.

Lensing & Refraction: Unlike previous frosted glass effects that simply blurred content, Liquid Glass actively bends and refracts the light from content underneath it. This creates a subtle warping effect, giving the impression of viewing content through a lens.

Layered Depth: The system is composed of distinct layers:

Content Layer: Where the app's primary content (text, images, media) resides.

Navigation Layer: A floating layer above the content where Liquid Glass is primarily used for controls like tab bars, toolbars, and sidebars.

Transient Layers: Interactive elements like menus, popovers, and activated sliders temporarily rise into the Liquid Glass layer during interaction.

Variants:

Regular: The most common variant. It is highly adaptive, changing its appearance based on the content scrolling beneath it and the ambient light of the environment.

Clear: A more transparent version that does not have the adaptive behaviors of the Regular variant. It is intended for use over media-rich content where maximum visibility of the background is desired.

1.2 Shape and Form
Liquid Glass abandons rigid, sharp-edged containers in favor of a softer, more organic aesthetic that harmonizes hardware and software.

Continuous Curves: UI elements now feature continuous, rounded forms that are concentric with the rounded corners of the device displays and app windows. This creates a more cohesive and nestling appearance.

Bubble-like Controls: Toolbars, tab bars, and other navigation elements are often presented as distinct "bubbles" that float above the content rather than being pinned to the screen edges. This frees up space and enhances the feeling of depth.

1.3 Adaptivity and Context
A key feature is the interface's ability to respond intelligently to its surroundings and user actions.

Content-Aware Appearance: As content scrolls beneath a Liquid Glass element (like a toolbar), the material dynamically adjusts. For instance, shadows may become more prominent to create separation and ensure legibility.

Light & Dark Mode Intelligence: Components can independently and automatically switch between light and dark appearances to maintain contrast and readability against varying backgrounds.

Color Spill: Light from colorful content can "spill" onto the surface of nearby Liquid Glass elements, subtly tinting them and creating a more integrated and harmonious visual experience.

Tinting: Developers can apply a deliberate tint to primary UI elements to draw emphasis while still retaining the core properties of the material.

Part 2: Animation Guide & Motion Principles
The animation in Liquid Glass is physics-based, aiming to make interactions feel intuitive, responsive, and delightful. The motion is designed to have a gel-like flexibility.

2.1 Physics-Based Interaction
Every animation is governed by a system that simulates real-world physical properties.

Gel-like Flexibility: When a user interacts with an element, it flexes and moves in tandem with the gesture, behaving like a lightweight, flexible gel.

Viscosity and Damping: Elements don't just move from point A to B. They animate with a sense of fluid dynamics, exhibiting properties of viscosity (resistance to flow) and damping (gradual settling) for a more natural feel.

Interruptibility: Animations are designed to be fully interruptible. A user can change their mind mid-gesture, and the animation will fluidly and instantly adapt to the new input, making the UI feel incredibly responsive.

2.2 Signature Animations
Several key animations define the interactive experience of Liquid Glass.

Flex & Energize on Interaction: On touch, Liquid Glass elements don't just change state; they "energize" with light. A specular highlight will flex across the surface, providing immediate visual feedback.

Fluid Morphing: Controls fluidly transform between states. A "play" icon seamlessly morphs into a "pause" symbol. A simple button can expand and morph into a menu or popover, maintaining a sense of object permanence.

Dynamic Tab Bars: In iOS, tab bars shrink to create more space for content as a user scrolls down. The moment the user scrolls up, the tab bar fluidly expands back into view.

Magnifier Loupe: The text cursor magnifier is redesigned to be more fluid, appearing like a droplet of glass that precisely lenses the text beneath it.

Part 3: Key Features and Components
The Liquid Glass design language is implemented across the entire user experience, from the smallest controls to system-level navigation.

3.1 Overhauled UI Components
Controls (Buttons, Sliders, Toggles): All standard controls have been redesigned with rounder forms. When interacted with, they temporarily transform into Liquid Glass, coming alive with light and fluid motion. Sliders and toggles, for example, will have their knobs adopt the material during manipulation.

Navigation & Toolbars: Sidebars and tab bars are key components of the floating navigation layer. They refract content behind them and can dynamically recede or expand based on context.

App Icons: Icons are now built with a layered system, similar to visionOS. They feature translucency and a glass-like shimmer effect that reacts to the device's movement, adding depth and dynamism to the Home Screen.

System Experiences: The new design is consistently applied to the Lock Screen, Home Screen, notifications, and Control Center, creating a unified aesthetic.

In-Place Alerts: Alerts and confirmation dialogs appear more seamlessly within the context of the app, often morphing from the control that triggered them.

3.2 Developer Guidelines and Best Practices
Apple's Human Interface Guidelines (HIG) provide clear direction for implementing Liquid Glass:

Use for Navigation, Not Content: Liquid Glass should be reserved for the interactive/navigation layer. The content layer should remain distinct to avoid visual confusion and maintain a clear hierarchy.

Avoid Stacking Glass on Glass: Placing Liquid Glass elements on top of each other is discouraged as it can lead to a crowded and distracting interface. Use fills and standard materials for elements that appear on top of a Liquid Glass surface.

Embrace Standard Components: Developers are encouraged to use standard SwiftUI, UIKit, and AppKit components, which will automatically adopt the new appearance and behavior.

Use Sparingly for Custom Views: If applying the effect to custom controls, it should be done judiciously to highlight only the most important functional elements. Overuse can distract from the content.

Ensure Legibility: Use vibrant system colors for text and icons placed on top of the material to ensure they remain legible in all contexts.