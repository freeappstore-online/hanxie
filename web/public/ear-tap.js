// Hands the microphone's sound to the app, about ten times a second.
class Tap extends AudioWorkletProcessor {
  constructor() {
    super();
    this.size = Math.round(sampleRate / 10);
    this.sound = new Float32Array(this.size);
    this.at = 0;
  }

  process([[channel]]) {
    if (channel) for (let i = 0; i < channel.length; i++) {
      this.sound[this.at++] = channel[i];
      if (this.at < this.size) continue;
      this.port.postMessage(this.sound, [this.sound.buffer]);
      this.sound = new Float32Array(this.size);
      this.at = 0;
    }
    return true;
  }
}
registerProcessor('ear-tap', Tap);
