// Each mic packet contains 20 ms. Keep sending all speech to Gemini, including
// soft consonants. A sustained quiet tail can flush the provider's end detector.
export class SpeechBoundary {
  private voiced = 0
  private quiet = 0
  private floor = 0.018

  reset() {
    this.voiced = this.quiet = 0
  }

  push(level: number) {
    const active = level > Math.max(0.065, this.floor * 3)
    if (active) {
      this.voiced++
      this.quiet = 0
      return 'speech'
    }
    this.floor += (Math.min(level, 0.06) - this.floor) * 0.04
    if (this.voiced && ++this.quiet >= 18) {
      const end = this.voiced >= 6
      this.reset()
      if (end) return 'end'
    }
    return 'quiet'
  }
}
