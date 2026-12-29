// Streaming tokens often end midway through a word. Only commit a word when
// whitespace, a clear terminator, or the provider's end-of-turn confirms it.
export class PhraseStream {
  private buffer = ''
  private first = true
  reset() {
    this.buffer = ''
    this.first = true
  }
  push(token: string, finish = false) {
    this.buffer += token
    const ready: string[] = []
    while (this.buffer) {
      let count = 0,
        end = 0
      for (const match of this.buffer.matchAll(/\S+\s+/gu)) {
        const word = match[0].trim()
        count++
        const i = match.index! + match[0].length
        const abbreviation = /^(?:Mr|Mrs|Ms|Dr|St|Prof|etc|[A-Z]|(?:[A-Za-z]\.)+[A-Za-z])\.$/i.test(word)
        if (
          (/[.!?।؟]["’”')]*$/u.test(word) && !abbreviation) ||
          (count >= 3 && /[,،;:]$/.test(word)) ||
          (count >= (this.first ? 5 : 11) && !abbreviation && !finish) ||
          i > 350
        ) {
          end = i
          break
        }
      }
      if (!end && (finish || /[!?।؟]\s*$/.test(this.buffer))) end = this.buffer.length
      if (!end) break
      const phrase = this.buffer
        .slice(0, end)
        .replace(/[*_#`]/g, '')
        .trim()
      this.buffer = this.buffer.slice(end)
      if (/[\p{L}\p{N}]/u.test(phrase)) {
        ready.push(phrase)
        this.first = false
      }
    }
    if (finish) this.reset()
    return ready
  }
}
