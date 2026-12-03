# Shotplan (촬영계획 스튜디오)

광고·브랜드·제품 홍보 영상 기획안을 촬영기획안으로 정리하는 Windows용 Electron 앱입니다.

## 폴더 구성

- `app/`: 앱 코드 전체. 배포 ZIP의 `resources/app` 폴더와 같습니다.
- `package/`: 배포 ZIP에 함께 들어 있는 안내 문서, 라이선스, 파일 목록.

`Shotplan.exe`, `.dll` 등 Electron 실행 파일(약 350MB)은 저장소에 넣지 않습니다.
원본 배포 ZIP은 GitHub 릴리스 `v1`(Shotplan-Team-0.6.0.zip)에 있습니다.

## 배포 ZIP 만들기

원본 배포 ZIP을 풀고 `resources/app` 폴더를 이 저장소의 `app/` 폴더로 바꿔 넣은 뒤 다시 압축합니다.
