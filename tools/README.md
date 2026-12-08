# 업데이트 배포 도구

Shotplan.exe에 들어 있는 Node로 실행한다. 별도 설치는 필요 없다.

## 처음 한 번: 서명 키 만들기

    tools\release.cmd keygen

- 비밀번호(8자 이상)를 정하면, 그 비밀번호로 잠근 개인키가 `%USERPROFILE%\.shotplan\release-key.pem`에 저장된다. 키 파일과 비밀번호는 절대 GitHub에 올리거나 남에게 보내지 않고, 따로 백업한다.
- 예전에 비밀번호 없이 만든 키는 `tools\release.cmd protect`로 비밀번호를 건다(키는 그대로).
- 화면에 나온 공개키를 `app/dist/updater.mjs`의 `UPDATE_PUBLIC_KEY`에 넣는다. 공개키는 공개해도 안전하다.

## 새 버전 배포

1. `app/package.json`의 `version`을 올리고, `app/dist/changelog.json` 맨 위에 그 버전의 바뀐 점을 적는다(앱의 "업데이트 내역"과 업데이트 알림에 그대로 보인다. 없으면 build가 멈춘다). 커밋하고 push한다.
2. 배포 파일 만들기(서명 키 비밀번호를 묻는다):

        tools\release.cmd build

3. GitHub 저장소 → Releases → Draft a new release에서 태그(예: v0.7.1)를 만들고 `release\<버전>\` 안의 파일 3개를 올린 뒤 "Set as the latest release"로 게시한다.

앱은 실행할 때 최신 릴리스를 확인하고, 서명이 맞으면 왼쪽 아래에 "새 버전 사용 가능"을 띄운다.

- 다른 PC에서 배포하려면 개인키 파일을 같은 위치에 복사한다.
- Electron 자체를 바꿔야 하는 업데이트는 `--min-electron <숫자>`를 붙이고 전체 zip을 따로 배포한다.
