/** 받침에 따라 조사를 고른다(을/를, 이/가, 과/와). 끝의 따옴표·괄호는 건너뛰고, 한글이 아닌 글자로 끝나면 받침 있는 쪽 */
export function josa(word: string, withFinal: string, without: string) {
  const core = word.replace(/["'”’)\]\s]+$/u, "");
  const code = core.charCodeAt(core.length - 1) - 0xac00;
  if (code < 0 || code > 11171) return word + withFinal;
  return word + (code % 28 ? withFinal : without);
}
