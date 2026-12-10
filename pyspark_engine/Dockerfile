# Official Apache Spark™ Python 3 container (https://spark.apache.org/)
FROM spark:python3

USER root
WORKDIR /opt/cinematics

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY . ./pyspark_engine

ENV PYSPARK_PYTHON=python3
ENV PYTHONPATH=/opt/cinematics

ENTRYPOINT ["/opt/spark/bin/spark-submit", "/opt/cinematics/pyspark_engine/cli.py"]
CMD ["--help"]
