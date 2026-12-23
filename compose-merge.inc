#!/usr/bin/env bash
# Docker Compose V2。调用方将 COMPOSE_DEPLOY_ROOT 设为仓库绝对路径。
# G2RAIN_BUSINESS_NAMES 保存重复 --business 参数，空值表示加载全部业务片段。

g2rain_compose_base_file() {
  printf '%s/compose.yaml' "${COMPOSE_DEPLOY_ROOT:?}"
}

g2rain_check_compose() {
  if ! docker compose version >/dev/null 2>&1; then
    echo "g2rain: 请安装 Docker 和 Compose V2 插件（docker compose）" >&2
    return 1
  fi
  local base
  base="$(g2rain_compose_base_file)" || return 1
  if [[ ! -f "$base" ]]; then
    echo "g2rain: 未找到主编排文件 $base" >&2
    return 1
  fi
  g2rain_business_yml_paths >/dev/null
}

# 每行一个路径。指定片段按参数顺序加载，否则按 Bash 文件名展开顺序加载。
g2rain_business_yml_paths() {
  local dir="${COMPOSE_DEPLOY_ROOT:?}/business.d" f
  if [[ -n "${G2RAIN_BUSINESS_NAMES:-}" ]]; then
    local names=() name
    read -r -a names <<< "$G2RAIN_BUSINESS_NAMES"
    for name in "${names[@]}"; do
      f="$dir/${name%.yml}.yml"
      if [[ ! -f "$f" ]]; then
        echo "g2rain: 未找到业务 compose 片段: $f" >&2
        return 1
      fi
      printf '%s\n' "$f"
    done
    return 0
  fi
  for f in "$dir"/*.yml; do
    [[ -f "$f" ]] || continue
    printf '%s\n' "$f"
  done
}

g2rain_compose_all_yml_fragments() {
  printf '%s\n' "$(g2rain_compose_base_file)"
  g2rain_business_yml_paths
}

g2rain_has_business_compose() {
  local paths
  paths="$(g2rain_business_yml_paths)" || return 1
  [[ -n "$paths" ]]
}

g2rain_dc() {
  local files file args=()
  # 先检查整个文件列表，避免缺少指定片段时仍对部分服务执行操作。
  files="$(g2rain_compose_all_yml_fragments)" || return 1
  while IFS= read -r file; do
    args+=(-f "$file")
  done <<< "$files"
  docker compose "${args[@]}" --project-directory "$COMPOSE_DEPLOY_ROOT" "$@"
}

# 在仓库根目录执行的等价命令前缀，使用与 g2rain_dc 相同的文件和顺序。
g2rain_compose_cli_hint() {
  local files file
  files="$(g2rain_compose_all_yml_fragments)" || return 1
  printf 'docker compose'
  while IFS= read -r file; do
    printf ' -f %q' "${file#"$COMPOSE_DEPLOY_ROOT"/}"
  done <<< "$files"
}
