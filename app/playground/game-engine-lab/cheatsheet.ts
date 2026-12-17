// The cheat sheet: every API of the teaching copy, the name it has in Phaser's API docs, and what it does.
// The teaching copy is NOT Phaser. It copies the shape of this part of the API. "Docs name" is what you search for
// in the Phaser documentation (https://docs.phaser.io). Check the docs for the version you install.

export type ApiRow = { code: string; docs: string; what: string; group: string };

export const CHEAT: ApiRow[] = [
    // game and scenes
    { group: "Game and scenes", code: "new Phaser.Game(config)", docs: "Phaser.Game, Phaser.Types.Core.GameConfig", what: "Starts the game: width, height, backgroundColor, physics, scene." },
    { group: "Game and scenes", code: "class X extends Phaser.Scene", docs: "Phaser.Scene", what: "A scene. super(\"Key\") names it." },
    { group: "Game and scenes", code: "init(data) / preload() / create(data) / update(time, delta)", docs: "Phaser.Scene#init, #preload, #create, #update", what: "The scene's life: init, load files, build, then every frame." },
    { group: "Game and scenes", code: "this.scene.start(key, data) / restart(data)", docs: "Phaser.Scenes.ScenePlugin#start, #restart", what: "Switch scenes. The data arrives in init(data)." },
    { group: "Game and scenes", code: "this.registry.set / get", docs: "Phaser.Data.DataManager (game.registry)", what: "Data shared by every scene." },
    // loading
    { group: "Loading", code: "this.load.image(key, url)", docs: "Phaser.Loader.LoaderPlugin#image", what: "Load a picture." },
    { group: "Loading", code: "this.load.spritesheet(key, url, { frameWidth, frameHeight })", docs: "Phaser.Loader.LoaderPlugin#spritesheet", what: "Load frames side by side." },
    { group: "Loading", code: "this.load.svg(key, url, { width, height })", docs: "Phaser.Loader.LoaderPlugin#svg", what: "Load an SVG picture at a size." },
    { group: "Loading", code: "this.load.audio(key, urls)", docs: "Phaser.Loader.LoaderPlugin#audio", what: "Load a sound (only noted in this lab)." },
    // game objects
    { group: "Game objects", code: "this.add.image(x, y, key)", docs: "Phaser.GameObjects.GameObjectFactory#image", what: "A picture." },
    { group: "Game objects", code: "this.add.sprite(x, y, key, frame?)", docs: "Phaser.GameObjects.GameObjectFactory#sprite", what: "A picture that can play animations." },
    { group: "Game objects", code: "this.add.text(x, y, text, style)", docs: "Phaser.GameObjects.GameObjectFactory#text", what: "Text. setText changes it." },
    { group: "Game objects", code: "this.add.rectangle(x, y, w, h, color)", docs: "Phaser.GameObjects.GameObjectFactory#rectangle", what: "A coloured box." },
    { group: "Game objects", code: "text.setText(...) / setColor / setFontSize", docs: "Phaser.GameObjects.Text#setText, #setColor, #setFontSize", what: "Change a text object." },
    { group: "Game objects", code: "setPosition, setOrigin, setScale, setAlpha, setDepth, setVisible, setAngle, setScrollFactor, setInteractive, destroy", docs: "Phaser.GameObjects.GameObject and components", what: "Common methods of every game object." },
    { group: "Game objects", code: "this.add.group() / this.physics.add.group()", docs: "Phaser.GameObjects.Group, Phaser.Physics.Arcade.Group", what: "Manage many objects. create, get, getChildren, children.iterate, countActive, killAndHide, maxSize." },
    // physics
    { group: "Arcade physics", code: "physics: { default: 'arcade', arcade: { gravity: { y } } }", docs: "Phaser.Types.Core.PhysicsConfig, Phaser.Types.Physics.Arcade.ArcadeWorldConfig", what: "Turn on Arcade Physics and set gravity." },
    { group: "Arcade physics", code: "this.physics.add.sprite / image / staticGroup", docs: "Phaser.Physics.Arcade.Factory#sprite, #image, #staticGroup", what: "Objects with a physics body." },
    { group: "Arcade physics", code: "setVelocity, setVelocityX, setVelocityY", docs: "Phaser.Physics.Arcade.Components.Velocity", what: "Speed in pixels per second." },
    { group: "Arcade physics", code: "setBounce, setCollideWorldBounds, setGravityY, setImmovable, setDrag", docs: "Phaser.Physics.Arcade.Components.*", what: "Body behaviour." },
    { group: "Arcade physics", code: "body.touching.down, body.blocked.down, body.onFloor()", docs: "Phaser.Physics.Arcade.Body#touching, #blocked, #onFloor", what: "Is the body standing on something?" },
    { group: "Arcade physics", code: "body.setAllowGravity(false)", docs: "Phaser.Physics.Arcade.Body#setAllowGravity", what: "A body that is not pulled down." },
    { group: "Arcade physics", code: "this.physics.add.collider(a, b, callback?)", docs: "Phaser.Physics.Arcade.Factory#collider", what: "Two things are solid to each other." },
    { group: "Arcade physics", code: "this.physics.add.overlap(a, b, callback)", docs: "Phaser.Physics.Arcade.Factory#overlap", what: "Tell me when two things touch, without pushing." },
    { group: "Arcade physics", code: "enableBody(reset, x, y, enable, show) / disableBody(disable, hide)", docs: "Phaser.Physics.Arcade.Components.Enable", what: "Switch a body on or off. Used for pickups and pooling." },
    { group: "Arcade physics", code: "this.physics.world.setBounds(x, y, w, h) / this.physics.pause()", docs: "Phaser.Physics.Arcade.World#setBounds, ArcadePhysics#pause", what: "The edges of the physics world, and a pause." },
    // input
    { group: "Input", code: "this.input.keyboard.createCursorKeys()", docs: "Phaser.Input.Keyboard.KeyboardPlugin#createCursorKeys", what: "left, right, up, down, space, shift. Each has isDown." },
    { group: "Input", code: "this.input.keyboard.addKey(...) / Phaser.Input.Keyboard.JustDown(key)", docs: "KeyboardPlugin#addKey, Phaser.Input.Keyboard.JustDown", what: "One key. JustDown is true once per press." },
    { group: "Input", code: "this.input.on('pointerdown', (pointer) => ...) / this.input.once(...)", docs: "Phaser.Input.InputPlugin, Phaser.Input.Pointer", what: "Mouse and touch. pointer.x, y, worldX, worldY. once runs the callback a single time." },
    { group: "Input", code: "obj.setInteractive(); obj.on('pointerdown', fn)", docs: "Phaser.GameObjects.GameObject#setInteractive", what: "Click on one object." },
    // time and tweens
    { group: "Time and tweens", code: "this.tweens.add({ targets, x, duration, yoyo, repeat, ease, onComplete })", docs: "Phaser.Tweens.TweenManager#add", what: "Change properties smoothly over time." },
    { group: "Time and tweens", code: "this.time.addEvent({ delay, callback, loop, repeat })", docs: "Phaser.Time.Clock#addEvent", what: "Run a function later or again and again." },
    { group: "Time and tweens", code: "this.time.delayedCall(ms, callback)", docs: "Phaser.Time.Clock#delayedCall", what: "Run a function once, later." },
    // animation
    { group: "Animation", code: "this.anims.create({ key, frames, frameRate, repeat })", docs: "Phaser.Animations.AnimationManager#create", what: "Define an animation." },
    { group: "Animation", code: "this.anims.generateFrameNumbers(key, { start, end })", docs: "Phaser.Animations.AnimationManager#generateFrameNumbers", what: "Frame list from a sprite sheet." },
    { group: "Animation", code: "sprite.anims.play(key, ignoreIfPlaying) / anims.stop()", docs: "Phaser.Animations.AnimationState#play, #stop", what: "Start and stop an animation." },
    // camera and tilemap
    { group: "Camera", code: "this.cameras.main.startFollow(target) / setBounds(x, y, w, h)", docs: "Phaser.Cameras.Scene2D.Camera#startFollow, #setBounds", what: "A camera that follows, and stays inside the map." },
    { group: "Tilemaps", code: "this.make.tilemap({ data, tileWidth, tileHeight })", docs: "Phaser.GameObjects.GameObjectCreator#tilemap", what: "A map from a 2D array of tile numbers." },
    { group: "Tilemaps", code: "map.addTilesetImage(name, key?) / map.createLayer(0, tileset, x, y)", docs: "Phaser.Tilemaps.Tilemap#addTilesetImage, #createLayer", what: "The tile pictures, and the drawn layer." },
    { group: "Tilemaps", code: "layer.setCollision([...]) / getTileAt / putTileAt / worldToTileX", docs: "Phaser.Tilemaps.TilemapLayer", what: "Solid tiles, and reading or changing tiles." },
    // sound and math
    { group: "Sound and maths", code: "this.sound.play(key) / this.sound.add(key)", docs: "Phaser.Sound.BaseSoundManager#play, #add", what: "Sound. Not played in this lab, only noted." },
    { group: "Sound and maths", code: "Phaser.Math.Between / FloatBetween / Clamp / Distance.Between", docs: "Phaser.Math", what: "Random numbers and small helpers." },
    { group: "Sound and maths", code: "scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH }", docs: "Phaser.Scale.ScaleManager", what: "Fit the game to the window. Accepted here, no effect." },
];

/** Things real Phaser has that the teaching copy does not. The real Phaser view in this lab runs the real library. */
export const NOT_COVERED = ["Graphics, Containers, TileSprite, particles, lights and shaders", "Matter physics", "Tiled JSON maps and atlases", "Scene plugins, cameras other than main, zoom", "Real audio playback", "Webfonts and bitmap text"];
