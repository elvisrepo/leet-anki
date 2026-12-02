export function validProjectPath(value) {
  return typeof value === 'string' && value.length <= 4096 && value.split('/').every(part =>
    part.length > 0 && part !== '.' && part !== '..' && !/[\\:\x00-\x1f\x7f]/.test(part));
}

export function projectFileName(relativePath) {
  return relativePath.slice(relativePath.lastIndexOf('/') + 1);
}
