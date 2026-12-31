function compareFiles(air, m4) {
  const paths = [...new Set([...Object.keys(air), ...Object.keys(m4)])].sort();

  return paths.map((path) => {
    let status;
    if (!Object.hasOwn(m4, path)) status = 'new';
    else if (!Object.hasOwn(air, path)) status = 'm4Only';
    else status = air[path] === m4[path] ? 'identical' : 'conflict';
    return { path, status };
  });
}
export { compareFiles };
