# Optional presentation layer for the HTML templates in g2rain-iam 1.0.0.
# Match complete, static brand elements only. The default sub_filter type is
# text/html. Leave the form, scripts, cookies, redirects and API bodies alone.
proxy_set_header Accept-Encoding "";
sub_filter '<title>登录</title>' '<title>中国电信 · 登录</title>';
sub_filter '<title>G2Rain IAM</title>' '<title>中国电信 · 统一身份认证</title>';
sub_filter '<span class="landing-brand-mark">⚡</span>' '<img src="/auth/china-telecom.png" alt="中国电信 China Telecom" width="150" height="43" style="display:block;filter:brightness(0) invert(1)">';
sub_filter '<span>G2Rain IAM</span>' '';
sub_filter '<h2 class="title">IAM 平台介绍</h2>' '<h2 class="title">中国电信统一身份认证</h2>';
sub_filter '<h1 class="title">G2Rain IAM</h1>' '<h1 class="title">中国电信统一身份认证</h1>';
sub_filter '<footer class="landing-footer">G2Rain IAM</footer>' '';

location = /auth/china-telecom.png {
    alias /etc/nginx/conf.d/china-telecom.png;
    default_type image/png;
}
