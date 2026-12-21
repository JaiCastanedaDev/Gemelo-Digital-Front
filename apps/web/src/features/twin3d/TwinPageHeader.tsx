import styles from './Twin3D.module.css';

export function TwinPageHeader() {
  return (
    <header>
      <h1>Gemelo 3D</h1>
      <p className={styles.intro}>Estado de los sensores sobre el modelo del conjunto.</p>
    </header>
  );
}
