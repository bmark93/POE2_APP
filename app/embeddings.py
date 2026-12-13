import threading
from typing import List
import fastembed

class EmbeddingService:
    def __init__(self, model_name: str = "BAAI/bge-small-en-v1.5", cache_dir: str | None = None, dim: int = 384) -> None:
        self.model_name = model_name
        self.cache_dir = cache_dir
        self._dim = dim
        self._model: fastembed.TextEmbedding | None = None
        self._lock = threading.Lock()

    @property
    def dim(self) -> int:
        return self._dim

    def _get_model(self) -> fastembed.TextEmbedding:
        if self._model is None:
            with self._lock:
                if self._model is None:
                    kwargs = {"model_name": self.model_name}
                    if self.cache_dir:
                        kwargs["cache_dir"] = self.cache_dir
                    self._model = fastembed.TextEmbedding(**kwargs)
        return self._model

    def embed_passages(self, texts: list[str]) -> list[list[float]]:
        if not texts:
            return []
        model = self._get_model()
        embeddings = model.passage_embed(texts)
        return [vec.tolist() for vec in embeddings]

    def embed_query(self, query: str) -> list[float]:
        if not query:
            return [0.0] * self._dim
        model = self._get_model()
        embeddings = model.query_embed(query)
        vec = next(iter(embeddings))
        return vec.tolist()
