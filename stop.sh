#!/bin/bash

# G2Rain部署停止脚本
# 作者: G2Rain团队
# 版本: 1.0

set -e

# 颜色定义
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# 日志函数
log_info() {
    echo -e "${BLUE}[INFO]${NC} $1"
}

log_success() {
    echo -e "${GREEN}[SUCCESS]${NC} $1"
}

log_warning() {
    echo -e "${YELLOW}[WARNING]${NC} $1"
}

log_error() {
    echo -e "${RED}[ERROR]${NC} $1"
}

# 停止服务
stop_services() {
    log_info "停止G2Rain服务..."
    if g2rain_has_business_compose; then
        log_info "将使用合并配置（主 compose + business.d 片段）停止"
    fi

    # 检查是否有运行中的服务
    if ! dc ps -q | grep -q .; then
        log_warning "没有运行中的G2Rain服务"
        return 0
    fi

    # 优雅停止服务
    log_info "正在优雅停止服务..."
    dc stop

    log_success "服务已停止"
}

# 清理容器（可选）
cleanup_containers() {
    local cleanup=$1
    
    if [ "$cleanup" = "--cleanup" ]; then
        log_warning "清理容器和网络..."
        
        # 停止并删除容器
        dc down
        
        # 清理未使用的镜像
        log_info "清理未使用的Docker镜像..."
        docker image prune -f
        
        log_success "清理完成"
    else
        log_info "容器已停止但未删除，数据已保留"
        log_info "如需完全清理，请使用: ./stop.sh --cleanup"
    fi
}

# 显示服务状态
show_status() {
    log_info "当前服务状态:"
    dc ps
    
    echo ""
    log_info "数据目录状态:"
    if [ -d "data" ]; then
        echo "  MySQL数据: data/mysql"
        echo "  Redis数据: data/redis"
        echo "  Kafka数据: Docker 命名卷 kafka_data（见 compose.yaml）"
    fi
    
    if [ -d "logs" ]; then
        echo "  日志目录: logs/"
    fi
}

# 显示帮助信息
show_help() {
    echo "G2Rain停止脚本使用说明:"
    echo ""
    echo "用法:"
    echo "  ./stop.sh                停止服务但保留容器"
    echo "  ./stop.sh --cleanup      停止服务并清理容器"
    echo "  ./stop.sh --business <名>  仅合并指定 business.d 片段（可重复，同 start.sh）"
    echo "  ./stop.sh --help         显示帮助信息"
    echo ""
    echo "选项:"
    echo "  --cleanup      停止服务并删除容器、网络和未使用的镜像"
    echo "  --business     与 business.d/README.md 说明一致"
    echo "  --help         显示此帮助信息"
    echo ""
    echo "说明: 使用 Docker Compose V2，将 business.d/*.yml 与根目录 compose.yaml 合并后执行 stop/down。"
    echo ""
}

# 主函数
main() {
    local SCRIPT_DIR
    SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
    G2RAIN_BUSINESS_NAMES=""
    local _stop_cleanup_opt=""

    while [ $# -gt 0 ]; do
        case "$1" in
            --business)
                if [[ -z "${2:-}" || "$2" == --* ]]; then
                    log_error "--business 需要指定片段名（见 business.d/README.md）"
                    exit 1
                fi
                G2RAIN_BUSINESS_NAMES="${G2RAIN_BUSINESS_NAMES}${G2RAIN_BUSINESS_NAMES:+ }$2"
                shift 2
                ;;
            --help)
                cd "$SCRIPT_DIR" || exit 1
                show_help
                exit 0
                ;;
            --cleanup)
                _stop_cleanup_opt="--cleanup"
                shift
                ;;
            *)
                log_error "未知参数: $1"
                cd "$SCRIPT_DIR" || exit 1
                show_help
                exit 1
                ;;
        esac
    done

    cd "$SCRIPT_DIR" || exit 1
    COMPOSE_DEPLOY_ROOT="$SCRIPT_DIR"
    # shellcheck disable=SC1091
    source "${SCRIPT_DIR}/compose-merge.inc"
    dc() { g2rain_dc "$@"; }

    echo "=========================================="
    echo "    G2Rain Docker Compose 停止脚本"
    echo "=========================================="
    echo ""

    if [ "$_stop_cleanup_opt" = "--cleanup" ]; then
        log_warning "将执行完整清理操作"
    else
        log_info "将停止服务但保留容器和数据"
    fi

    g2rain_check_compose
    stop_services
    cleanup_containers "$_stop_cleanup_opt"
    show_status
    
    echo ""
    log_success "G2Rain服务已停止"
    echo ""
    echo "重新启动服务:"
    echo "  ./start.sh"
    echo ""
    echo "查看服务状态:"
    echo "  $(g2rain_compose_cli_hint) ps"
    echo ""
}

# 执行主函数
main "$@"
