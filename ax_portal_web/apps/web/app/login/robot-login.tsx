import type { FormEventHandler } from "react";
import { Button } from "../../components/ui";
import styles from "./login.module.css";

type RobotLoginProps = {
  username: string;
  password: string;
  debug: boolean;
  submitting: boolean;
  error: string;
  onUsernameChange: (value: string) => void;
  onPasswordChange: (value: string) => void;
  onSubmit: FormEventHandler<HTMLFormElement>;
};

export function RobotLogin({
  username,
  password,
  debug,
  submitting,
  error,
  onUsernameChange,
  onPasswordChange,
  onSubmit,
}: RobotLoginProps) {
  return (
    <section className={styles.robotStage} aria-labelledby="robot-login-heading">
      <div className={styles.robotAura} aria-hidden="true" />
      <div className={styles.robot}>
        <svg
          aria-hidden="true"
          className={styles.robotArms}
          viewBox="0 0 440 420"
          fill="none"
        >
          <defs>
            <linearGradient id="rl-arm-shell" x1="10" y1="0" x2="95" y2="0" gradientUnits="userSpaceOnUse">
              <stop stopColor="#b6bec3" />
              <stop offset=".35" stopColor="#fafbf6" />
              <stop offset=".7" stopColor="#e0e5e0" />
              <stop offset="1" stopColor="#8c979d" />
            </linearGradient>
            <linearGradient id="rl-arm-joint" x1="10" y1="0" x2="65" y2="0" gradientUnits="userSpaceOnUse">
              <stop stopColor="#101923" />
              <stop offset=".5" stopColor="#3a4651" />
              <stop offset="1" stopColor="#080e16" />
            </linearGradient>
            <g id="rl-robot-arm">
              <rect x="14" y="12" width="79" height="89" rx="35" fill="url(#rl-arm-shell)" stroke="#f4fbff" strokeOpacity=".6" />
              <path d="M26 91L74 96L69 183Q47 199 23 180Z" fill="url(#rl-arm-shell)" stroke="#7b888e" />
              <ellipse cx="46" cy="187" rx="26" ry="22" fill="url(#rl-arm-joint)" />
              <path d="M22 197Q45 208 69 198L74 287Q48 305 13 287Z" fill="url(#rl-arm-shell)" stroke="#87949a" />
              <path d="M20 214L20 270" stroke="#fff" strokeWidth="2" strokeOpacity=".65" />
              <path d="M48 226L46 251" stroke="#bafcff" strokeWidth="4" strokeLinecap="round" />
              <path d="M18 290Q48 299 73 286L82 330L62 357L24 348L9 322Z" fill="url(#rl-arm-shell)" stroke="#9eaaad" />
              <path d="M61 304Q88 295 91 311Q90 325 73 335" stroke="#dce4df" strokeWidth="14" strokeLinecap="round" />
              <path d="M24 331Q37 348 59 345M18 343Q33 364 57 358M22 359Q34 376 54 370M30 374Q40 385 54 381" stroke="url(#rl-arm-joint)" strokeWidth="12" strokeLinecap="round" />
              <path d="M39 54H60" stroke="#c6ffff" strokeWidth="4" strokeLinecap="round" />
            </g>
          </defs>
          <use href="#rl-robot-arm" />
          <use href="#rl-robot-arm" transform="translate(440 0) scale(-1 1)" />
        </svg>

        <div className={styles.robotHead}>
          <div className={styles.robotVisor}>
            <span className={styles.visorStatus}><i aria-hidden="true" /> PORTAL</span>
            <h1 id="robot-login-heading">Welcome</h1>
            <span className={styles.visorCaption}>READY TO CONNECT</span>
          </div>
        </div>
        <div className={styles.robotNeck} aria-hidden="true" />

        <div className={styles.robotBody}>
          <div className={styles.robotChest} aria-hidden="true">
            <div className={styles.chestSensor}><i /></div>
            <span>ROBOTICS LAB</span>
          </div>
          <form aria-label="AD 로그인" className={styles.robotAbdomen} onSubmit={onSubmit}>
            {error && <div className={styles.loginError} role="alert">{error}</div>}
            <label className={styles.loginField}>
              <span>AD 아이디</span>
              <input
                autoComplete="username"
                autoFocus
                disabled={debug}
                maxLength={255}
                onChange={(event) => onUsernameChange(event.target.value)}
                placeholder="아이디 또는 이메일"
                required={!debug}
                value={username}
              />
            </label>
            <label className={styles.loginField}>
              <span>비밀번호</span>
              <input
                autoComplete="current-password"
                disabled={debug}
                maxLength={1024}
                onChange={(event) => onPasswordChange(event.target.value)}
                placeholder="비밀번호"
                required={!debug}
                type="password"
                value={password}
              />
            </label>
            <Button
              className={styles.loginButton}
              disabled={submitting || (!debug && (!username.trim() || !password))}
              tone="primary"
              type="submit"
            >
              {submitting ? "연결 중..." : "AD 로그인"}
              {!submitting && <span aria-hidden="true">→</span>}
            </Button>
            <p className={styles.loginHint}>
              {debug ? "테스트 모드 · test 계정으로 연결" : "LG전자 계정 · 사내망 / VPN"}
            </p>
          </form>
          <div className={styles.bodyIndicator} aria-hidden="true"><i /><i /><i /></div>
        </div>
        <div className={styles.robotPelvis} aria-hidden="true"><span /></div>
        <div className={styles.robotLegs} aria-hidden="true"><span /><span /></div>
        <div className={styles.robotPlatform} aria-hidden="true" />
      </div>
    </section>
  );
}
